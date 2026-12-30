import { NextRequest, NextResponse } from "next/server";
import { InventoryTxType, SalesOrderStatus } from "@prisma/client";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { executeInventoryTransaction } from "@/lib/inventory-service";
import { generateDocNumber } from "@/lib/utils";
import { recordAuditLog } from "@/lib/audit";

const createDeliverySchema = z.object({
  salesOrderId: z.string().min(1),
  transporter: z.string().min(2),
  trackingNumber: z.string().min(2),
  notes: z.string().optional(),
  items: z
    .array(
      z.object({
        salesOrderItemId: z.string().min(1),
        dispatchedQty: z.number().positive(),
        batchNumber: z.string().optional(),
      })
    )
    .min(1),
});

const confirmDeliverySchema = z.object({
  deliveryId: z.string().min(1),
  customerSignedBy: z.string().min(2),
  podUrl: z.string().optional(),
});

export async function GET() {
  try {
    const user = await requireRole([
      "SUPER_ADMIN",
      "ADMIN",
      "SALES_MANAGER",
      "SALES_EXECUTIVE",
      "SALES_EMPLOYEE",
      "STORE_MANAGER",
      "DELIVERY_EMPLOYEE",
      "MANAGEMENT_VIEWER",
    ]);

    const [deliveries, dispatchableOrders] = await Promise.all([
      prisma.salesDelivery.findMany({
        where: { salesOrder: { organizationId: user.organizationId } },
        include: {
          customer: { select: { companyName: true, shippingAddress: true } },
          salesOrder: { select: { orderNumber: true, status: true } },
          items: true,
        },
        orderBy: { dispatchDate: "desc" },
      }),
      prisma.salesOrder.findMany({
        where: {
          organizationId: user.organizationId,
          status: {
            in: [
              "APPROVED",
              "CONFIRMED",
              "PROCESSING",
              "READY_FOR_DISPATCH",
              "PARTIALLY_DISPATCHED",
            ],
          },
        },
        include: {
          customer: { select: { companyName: true } },
          items: true,
        },
        orderBy: { orderDate: "desc" },
      }),
    ]);

    return NextResponse.json({ deliveries, dispatchableOrders });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireRole([
      "SUPER_ADMIN",
      "ADMIN",
      "STORE_MANAGER",
      "DELIVERY_EMPLOYEE",
      "SALES_MANAGER",
    ]);
    const body = await parseBody(req, createDeliverySchema);

    const order = await prisma.salesOrder.findUnique({
      where: { id: body.salesOrderId },
      include: { items: true },
    });
    if (!order) {
      return NextResponse.json({ error: "Sales order not found" }, { status: 404 });
    }

    const wh = await prisma.warehouse.findFirst({ where: { organizationId: order.organizationId } });
    if (!wh) {
      return NextResponse.json({ error: "Warehouse not found" }, { status: 400 });
    }

    const challanNumber = generateDocNumber("DC");

    const delivery = await prisma.$transaction(async (tx) => {
      const delItems: {
        salesOrderItemId: string;
        itemId?: string | null;
        partNumber: string;
        dispatchedQty: number;
        batchNumber?: string;
      }[] = [];

      for (const reqItem of body.items) {
        const soItem = order.items.find((i) => i.id === reqItem.salesOrderItemId);
        if (!soItem) continue;
        const maxRemaining = Math.max(0, soItem.orderedQty - soItem.dispatchedQty);
        const qtyToDispatch = Math.min(reqItem.dispatchedQty, maxRemaining);
        if (qtyToDispatch <= 0) continue;

        if (soItem.itemId) {
          await executeInventoryTransaction(
            {
              itemId: soItem.itemId,
              warehouseId: wh.id,
              userId: user.id,
              txType: InventoryTxType.STOCK_OUTWARD,
              quantity: qtyToDispatch,
              batchNumber: reqItem.batchNumber || "DEFAULT",
              referenceType: "SALES_DELIVERY",
              referenceId: challanNumber,
              remarks: `Dispatched via ${challanNumber} for ${order.orderNumber}`,
            },
            tx
          );
        }

        await tx.salesOrderItem.update({
          where: { id: soItem.id },
          data: {
            dispatchedQty: soItem.dispatchedQty + qtyToDispatch,
            reservedQty: Math.max(0, soItem.reservedQty - qtyToDispatch),
          },
        });

        delItems.push({
          salesOrderItemId: soItem.id,
          itemId: soItem.itemId,
          partNumber: soItem.partNumber,
          dispatchedQty: qtyToDispatch,
          batchNumber: reqItem.batchNumber || "DEFAULT",
        });
      }

      if (delItems.length === 0) {
        throw new Error("No remaining quantities to dispatch");
      }

      const created = await tx.salesDelivery.create({
        data: {
          salesOrderId: order.id,
          customerId: order.customerId,
          challanNumber,
          transporter: body.transporter,
          trackingNumber: body.trackingNumber,
          notes: body.notes,
          items: { create: delItems },
        },
        include: { items: true },
      });

      const updatedItems = await tx.salesOrderItem.findMany({
        where: { salesOrderId: order.id },
      });
      const allDispatched = updatedItems.every((i) => i.dispatchedQty >= i.orderedQty);
      const nextStatus: SalesOrderStatus = allDispatched ? "DISPATCHED" : "PARTIALLY_DISPATCHED";

      await tx.salesOrder.update({
        where: { id: order.id },
        data: {
          status: nextStatus,
          events: {
            create: {
              eventType: nextStatus,
              description: `Delivery Challan ${challanNumber} dispatched (${body.transporter} · ${body.trackingNumber})`,
              actorName: user.fullName,
            },
          },
        },
      });

      return created;
    });

    await recordAuditLog({
      userId: user.id,
      action: "CREATE_SALES_DELIVERY",
      entityType: "SalesDelivery",
      entityId: delivery.id,
      newValue: { challanNumber: delivery.challanNumber, salesOrderId: order.id },
    });

    return NextResponse.json({ delivery }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireRole([
      "SUPER_ADMIN",
      "ADMIN",
      "DELIVERY_EMPLOYEE",
      "STORE_MANAGER",
      "SALES_MANAGER",
    ]);
    const body = await parseBody(req, confirmDeliverySchema);

    const updated = await prisma.salesDelivery.update({
      where: { id: body.deliveryId },
      data: {
        customerSignedBy: body.customerSignedBy,
        podUrl: body.podUrl || null,
        deliveredAt: new Date(),
      },
    });

    await prisma.salesOrder.update({
      where: { id: updated.salesOrderId },
      data: {
        status: "DELIVERED",
        events: {
          create: {
            eventType: "DELIVERED",
            description: `Delivered and confirmed by ${body.customerSignedBy} (Challan ${updated.challanNumber})`,
            actorName: user.fullName,
          },
        },
      },
    });

    return NextResponse.json({ delivery: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
