import { NextRequest, NextResponse } from "next/server";
import { InventoryTxType } from "@prisma/client";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { executeInventoryTransaction } from "@/lib/inventory-service";
import { generateDocNumber } from "@/lib/utils";
import { recordAuditLog } from "@/lib/audit";

const createOrderSchema = z.object({
  customerId: z.string().min(1),
  expectedDeliveryDate: z.string().min(1),
  paymentTerms: z.string().default("Net 30"),
  shippingCharges: z.number().min(0).default(0),
  items: z
    .array(
      z.object({
        itemId: z.string().optional(),
        partNumber: z.string().min(1),
        description: z.string().min(1),
        orderedQty: z.number().positive(),
        unit: z.string().default("Nos"),
        unitPrice: z.number().min(0),
        gstRate: z.number().min(0).default(18),
      })
    )
    .min(1),
});

const patchOrderSchema = z.object({
  salesOrderId: z.string().min(1),
  action: z.enum(["APPROVE", "CANCEL", "DISPATCH"]),
  transporter: z.string().optional(),
  trackingNumber: z.string().optional(),
  cancellationReason: z.string().optional(),
});

export async function GET() {
  try {
    const user = await requireRole([
      "SUPER_ADMIN",
      "ADMIN",
      "SALES_MANAGER",
      "SALES_EXECUTIVE",
      "STORE_MANAGER",
      "ACCOUNTS_MANAGER",
      "FINANCE_EXECUTIVE",
      "MANAGEMENT_VIEWER",
    ]);

    const [orders, customers, items] = await Promise.all([
      prisma.salesOrder.findMany({
        where: { organizationId: user.organizationId },
        include: {
          customer: { select: { id: true, companyName: true, gstin: true, stateCode: true, billingAddress: true, shippingAddress: true } },
          salesExecutive: { include: { user: { select: { fullName: true } } } },
          items: { include: { item: { include: { inventories: true } } } },
          deliveries: true,
          invoices: true,
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.customer.findMany({
        where: { organizationId: user.organizationId, deletedAt: null },
        select: { id: true, companyName: true, customerCode: true, billingAddress: true, shippingAddress: true },
      }),
      prisma.item.findMany({
        where: { organizationId: user.organizationId, deletedAt: null },
        include: { inventories: true },
      }),
    ]);

    return NextResponse.json({ orders, customers, items });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "SALES_MANAGER", "SALES_EXECUTIVE"]);
    const body = await parseBody(req, createOrderSchema);

    const customer = await prisma.customer.findUnique({ where: { id: body.customerId } });
    if (!customer) return NextResponse.json({ error: "Customer not found" }, { status: 404 });

    const exec = await prisma.salesExecutive.findFirst({ where: { userId: user.id } });

    let subtotal = 0;
    let gstAmount = 0;
    const itemRows = body.items.map((i) => {
      const base = i.orderedQty * i.unitPrice;
      const gst = (base * i.gstRate) / 100;
      subtotal += base;
      gstAmount += gst;
      return {
        itemId: i.itemId || null,
        partNumber: i.partNumber,
        description: i.description,
        orderedQty: i.orderedQty,
        unit: i.unit,
        unitPrice: i.unitPrice,
        gstRate: i.gstRate,
        totalAmount: Number((base + gst).toFixed(2)),
      };
    });

    const orderNumber = generateDocNumber("SO");
    // Note: Stock is NEVER deducted on order creation; only on authorized dispatch.
    const order = await prisma.salesOrder.create({
      data: {
        organizationId: user.organizationId,
        customerId: customer.id,
        salesExecutiveId: exec?.id ?? null,
        orderNumber,
        expectedDeliveryDate: new Date(body.expectedDeliveryDate),
        billingAddress: customer.billingAddress,
        shippingAddress: customer.shippingAddress,
        paymentTerms: body.paymentTerms,
        subtotal: Number(subtotal.toFixed(2)),
        gstAmount: Number(gstAmount.toFixed(2)),
        shippingCharges: body.shippingCharges,
        totalAmount: Number((subtotal + gstAmount + body.shippingCharges).toFixed(2)),
        currency: "INR",
        status: "PENDING_APPROVAL",
        items: { create: itemRows },
        events: {
          create: {
            eventType: "CREATED",
            description: `Sales Order ${orderNumber} created`,
            actorName: user.fullName,
          },
        },
      },
      include: { items: true },
    });

    await recordAuditLog({
      userId: user.id,
      action: "CREATE_SALES_ORDER",
      entityType: "SalesOrder",
      entityId: order.id,
      newValue: { orderNumber: order.orderNumber, totalAmount: order.totalAmount },
    });

    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await parseBody(req, patchOrderSchema);
    const order = await prisma.salesOrder.findUnique({
      where: { id: body.salesOrderId },
      include: { items: { include: { item: { include: { inventories: true } } } } },
    });
    if (!order) return NextResponse.json({ error: "Sales Order not found" }, { status: 404 });

    const defaultWh = await prisma.warehouse.findFirst({ where: { organizationId: order.organizationId } });

    if (body.action === "APPROVE") {
      const user = await requireRole(["SUPER_ADMIN", "SALES_MANAGER"]);
      const shortages: { partNumber: string; shortage: number }[] = [];

      await prisma.$transaction(async (tx) => {
        for (const it of order.items) {
          if (!it.itemId || !defaultWh) continue;
          const totalAvailable = it.item?.inventories.reduce((s, inv) => s + inv.availableQty, 0) ?? 0;
          const reserveQty = Math.min(totalAvailable, it.orderedQty);

          if (reserveQty > 0) {
            await tx.stockReservation.create({
              data: {
                itemId: it.itemId,
                warehouseId: defaultWh.id,
                quantity: reserveQty,
                status: "ACTIVE",
              },
            });
            await tx.salesOrderItem.update({
              where: { id: it.id },
              data: { reservedQty: reserveQty },
            });
          }

          if (totalAvailable < it.orderedQty) {
            shortages.push({ partNumber: it.partNumber, shortage: it.orderedQty - totalAvailable });
          }
        }

        await tx.salesOrder.update({
          where: { id: order.id },
          data: {
            status: shortages.length > 0 ? "PROCESSING" : "READY_FOR_DISPATCH",
            events: {
              create: {
                eventType: "APPROVED_AND_RESERVED",
                description:
                  shortages.length > 0
                    ? `Order approved. Shortages detected: ${shortages.map((s) => `${s.partNumber} (-${s.shortage})`).join(", ")}`
                    : "Order approved & full inventory reserved",
                actorName: user.fullName,
              },
            },
          },
        });
      });

      return NextResponse.json({ approved: true, shortages });
    }

    if (body.action === "CANCEL") {
      const user = await requireRole(["SUPER_ADMIN", "SALES_MANAGER"]);
      await prisma.salesOrder.update({
        where: { id: order.id },
        data: {
          status: "CANCELLED",
          cancellationReason: body.cancellationReason || "Cancelled by Sales Manager",
          events: {
            create: {
              eventType: "CANCELLED",
              description: "Order cancelled and stock reservations released",
              actorName: user.fullName,
            },
          },
        },
      });
      return NextResponse.json({ cancelled: true });
    }

    if (body.action === "DISPATCH") {
      const user = await requireRole(["SUPER_ADMIN", "STORE_MANAGER", "SALES_MANAGER"]);
      if (!defaultWh) return NextResponse.json({ error: "Warehouse not found" }, { status: 400 });

      const challanNumber = generateDocNumber("DC");
      const delivery = await prisma.$transaction(async (tx) => {
        const delItems: { salesOrderItemId: string; itemId?: string | null; partNumber: string; dispatchedQty: number }[] = [];

        for (const it of order.items) {
          const remaining = it.orderedQty - it.dispatchedQty;
          if (remaining <= 0) continue;

          if (it.itemId) {
            await executeInventoryTransaction(
              {
                itemId: it.itemId,
                warehouseId: defaultWh.id,
                userId: user.id,
                txType: InventoryTxType.STOCK_OUTWARD,
                quantity: remaining,
                referenceType: "SALES_DELIVERY",
                referenceId: challanNumber,
                remarks: `Dispatched for ${order.orderNumber}`,
              },
              tx
            );
          }

          await tx.salesOrderItem.update({
            where: { id: it.id },
            data: { dispatchedQty: it.orderedQty, reservedQty: 0 },
          });

          delItems.push({
            salesOrderItemId: it.id,
            itemId: it.itemId,
            partNumber: it.partNumber,
            dispatchedQty: remaining,
          });
        }

        const del = await tx.salesDelivery.create({
          data: {
            salesOrderId: order.id,
            customerId: order.customerId,
            challanNumber,
            transporter: body.transporter || "BlueDart Surface",
            trackingNumber: body.trackingNumber || `BD-${Date.now().toString().slice(-8)}`,
            items: { create: delItems },
          },
        });

        await tx.salesOrder.update({
          where: { id: order.id },
          data: {
            status: "DISPATCHED",
            events: {
              create: {
                eventType: "DISPATCHED",
                description: `Dispatched via Delivery Challan ${challanNumber}`,
                actorName: user.fullName,
              },
            },
          },
        });

        return del;
      });

      return NextResponse.json({ delivery });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
