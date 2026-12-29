import { NextRequest, NextResponse } from "next/server";
import { InventoryTxType } from "@prisma/client";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/auth";
import { handleApiError, parseBody, withIdempotency } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { executeInventoryTransaction, transferWarehouseStock } from "@/lib/inventory-service";
import { recordAuditLog } from "@/lib/audit";

const txSchema = z.object({
  itemId: z.string().min(1),
  warehouseId: z.string().min(1),
  toWarehouseId: z.string().optional(),
  txType: z.nativeEnum(InventoryTxType),
  quantity: z.number().positive(),
  unitCost: z.number().min(0).optional(),
  batchNumber: z.string().optional(),
  serialNumber: z.string().optional(),
  remarks: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    await requireAuth();
    const itemId = req.nextUrl.searchParams.get("itemId");

    const transactions = await prisma.inventoryTransaction.findMany({
      where: itemId ? { itemId } : undefined,
      include: {
        item: { select: { itemCode: true, mpn: true, name: true, unit: true } },
        user: { select: { fullName: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return NextResponse.json({ transactions });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "STORE_MANAGER"]);
    const body = await parseBody(req, txSchema);

    return await withIdempotency<Record<string, unknown>>(req, "/api/v1/inventory/transactions", async () => {
      if (body.txType === InventoryTxType.STOCK_TRANSFER_OUT && body.toWarehouseId) {
        const result = await transferWarehouseStock({
          itemId: body.itemId,
          fromWarehouseId: body.warehouseId,
          toWarehouseId: body.toWarehouseId,
          userId: user.id,
          quantity: body.quantity,
          batchNumber: body.batchNumber,
          remarks: body.remarks,
        });
        await recordAuditLog({
          userId: user.id,
          action: "STOCK_TRANSFER",
          entityType: "Inventory",
          entityId: body.itemId,
          newValue: body,
        });
        return { status: 201, body: result };
      }

      const result = await executeInventoryTransaction({
        itemId: body.itemId,
        warehouseId: body.warehouseId,
        userId: user.id,
        txType: body.txType,
        quantity: body.quantity,
        unitCost: body.unitCost,
        batchNumber: body.batchNumber,
        serialNumber: body.serialNumber,
        referenceType: "MANUAL_TX",
        remarks: body.remarks,
      });

      await recordAuditLog({
        userId: user.id,
        action: body.txType,
        entityType: "Inventory",
        entityId: body.itemId,
        newValue: { quantity: body.quantity, balanceAfter: result.inventory.availableQty },
      });

      return { status: 201, body: result };
    });
  } catch (err) {
    return handleApiError(err);
  }
}
