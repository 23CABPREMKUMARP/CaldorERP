import { InventoryTxType, Prisma } from "@prisma/client";
import { prisma } from "./prisma";

export class InsufficientStockError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InsufficientStockError";
  }
}

export interface StockMutationInput {
  itemId: string;
  warehouseId: string;
  userId: string;
  txType: InventoryTxType;
  quantity: number;
  batchNumber?: string;
  serialNumber?: string;
  unitCost?: number;
  referenceType?: string;
  referenceId?: string;
  remarks?: string;
}

/**
 * Pure calculation helper for unit-testing stock invariants.
 */
export function computeNewBalance(
  currentAvailable: number,
  delta: number
): number {
  const next = Number((currentAvailable + delta).toFixed(4));
  if (next < 0) {
    throw new InsufficientStockError(
      `Insufficient stock: available ${currentAvailable}, attempted delta ${delta}`
    );
  }
  return next;
}

/**
 * Transaction-safe inventory mutation. Never modifies stock without writing an InventoryTransaction ledger record.
 */
export async function executeInventoryTransaction(
  input: StockMutationInput,
  txClient?: Prisma.TransactionClient
) {
  if (input.quantity <= 0) {
    throw new Error("Transaction quantity must be greater than zero");
  }

  const run = async (tx: Prisma.TransactionClient) => {
    const batch = input.batchNumber || "DEFAULT";

    const existing = await tx.inventory.findUnique({
      where: {
        itemId_warehouseId_batchNumber: {
          itemId: input.itemId,
          warehouseId: input.warehouseId,
          batchNumber: batch,
        },
      },
    });

    const isOutward =
      input.txType === InventoryTxType.STOCK_OUTWARD ||
      input.txType === InventoryTxType.MATERIAL_ISSUE ||
      input.txType === InventoryTxType.STOCK_TRANSFER_OUT;

    const delta = isOutward ? -input.quantity : input.quantity;
    const balanceBefore = existing?.availableQty ?? 0;
    const balanceAfter = computeNewBalance(balanceBefore, delta);

    const updatedInv = await tx.inventory.upsert({
      where: {
        itemId_warehouseId_batchNumber: {
          itemId: input.itemId,
          warehouseId: input.warehouseId,
          batchNumber: batch,
        },
      },
      update: {
        availableQty: balanceAfter,
      },
      create: {
        itemId: input.itemId,
        warehouseId: input.warehouseId,
        batchNumber: batch,
        availableQty: balanceAfter,
        reservedQty: 0,
      },
    });

    const ledger = await tx.inventoryTransaction.create({
      data: {
        itemId: input.itemId,
        warehouseId: input.warehouseId,
        userId: input.userId,
        txType: input.txType,
        quantity: input.quantity,
        balanceBefore,
        balanceAfter,
        unitCost: input.unitCost ?? 0,
        batchNumber: batch,
        serialNumber: input.serialNumber ?? null,
        referenceType: input.referenceType ?? null,
        referenceId: input.referenceId ?? null,
        remarks: input.remarks ?? null,
      },
    });

    // Update item average cost / last purchase date on inward receipts
    if (!isOutward && input.unitCost && input.unitCost > 0) {
      await tx.item.update({
        where: { id: input.itemId },
        data: {
          averageCost: input.unitCost,
          lastPurchaseDate: new Date(),
        },
      });
    }

    return { inventory: updatedInv, transaction: ledger };
  };

  if (txClient) {
    return run(txClient);
  }
  return prisma.$transaction(run);
}

/**
 * Transfers stock atomically between two warehouses.
 */
export async function transferWarehouseStock(params: {
  itemId: string;
  fromWarehouseId: string;
  toWarehouseId: string;
  userId: string;
  quantity: number;
  batchNumber?: string;
  remarks?: string;
}) {
  if (params.fromWarehouseId === params.toWarehouseId) {
    throw new Error("Source and destination warehouses must be different");
  }

  return prisma.$transaction(async (tx) => {
    const outRes = await executeInventoryTransaction(
      {
        itemId: params.itemId,
        warehouseId: params.fromWarehouseId,
        userId: params.userId,
        txType: InventoryTxType.STOCK_TRANSFER_OUT,
        quantity: params.quantity,
        batchNumber: params.batchNumber,
        referenceType: "TRANSFER",
        referenceId: params.toWarehouseId,
        remarks: params.remarks || "Inter-warehouse transfer out",
      },
      tx
    );

    const inRes = await executeInventoryTransaction(
      {
        itemId: params.itemId,
        warehouseId: params.toWarehouseId,
        userId: params.userId,
        txType: InventoryTxType.STOCK_TRANSFER_IN,
        quantity: params.quantity,
        batchNumber: params.batchNumber,
        referenceType: "TRANSFER",
        referenceId: params.fromWarehouseId,
        remarks: params.remarks || "Inter-warehouse transfer in",
      },
      tx
    );

    return { outRes, inRes };
  });
}
