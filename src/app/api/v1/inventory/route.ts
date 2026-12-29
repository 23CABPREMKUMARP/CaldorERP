import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";

const createItemSchema = z.object({
  itemCode: z.string().min(2),
  partNumber: z.string().min(2),
  mpn: z.string().min(2),
  name: z.string().min(2),
  description: z.string().optional(),
  categoryId: z.string().min(1),
  manufacturerId: z.string().optional(),
  preferredVendorId: z.string().optional(),
  unit: z.string().default("Nos"),
  minStock: z.number().min(0).default(10),
  maxStock: z.number().min(1).default(500),
  reorderLevel: z.number().min(0).default(20),
  standardPrice: z.number().min(0).default(0),
  rohsCompliant: z.boolean().default(true),
  reachCompliant: z.boolean().default(true),
  batchTracked: z.boolean().default(false),
  serialTracked: z.boolean().default(false),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    const q = req.nextUrl.searchParams.get("q")?.trim();
    const stockFilter = req.nextUrl.searchParams.get("filter"); // low | out | all

    const [items, warehouses, categories, manufacturers, vendors] = await Promise.all([
      prisma.item.findMany({
        where: {
          organizationId: user.organizationId,
          deletedAt: null,
          ...(q
            ? {
                OR: [
                  { name: { contains: q, mode: "insensitive" } },
                  { mpn: { contains: q, mode: "insensitive" } },
                  { partNumber: { contains: q, mode: "insensitive" } },
                  { itemCode: { contains: q, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        include: {
          category: true,
          manufacturer: true,
          preferredVendor: true,
          inventories: {
            include: { warehouse: true, location: true },
          },
        },
        orderBy: { itemCode: "asc" },
      }),
      prisma.warehouse.findMany({ where: { organizationId: user.organizationId } }),
      prisma.itemCategory.findMany({ orderBy: { name: "asc" } }),
      prisma.manufacturer.findMany({ orderBy: { name: "asc" } }),
      prisma.vendor.findMany({ where: { organizationId: user.organizationId, status: "APPROVED" } }),
    ]);

    const enriched = items
      .map((item) => {
        const totalAvailable = item.inventories.reduce((s, inv) => s + inv.availableQty, 0);
        const totalReserved = item.inventories.reduce((s, inv) => s + inv.reservedQty, 0);
        const stockStatus =
          totalAvailable <= 0
            ? "OUT_OF_STOCK"
            : totalAvailable <= item.reorderLevel
            ? "LOW_STOCK"
            : "IN_STOCK";
        return {
          ...item,
          totalAvailable,
          totalReserved,
          stockStatus,
        };
      })
      .filter((item) => {
        if (stockFilter === "low") return item.stockStatus === "LOW_STOCK";
        if (stockFilter === "out") return item.stockStatus === "OUT_OF_STOCK";
        return true;
      });

    return NextResponse.json({
      items: enriched,
      warehouses,
      categories,
      manufacturers,
      vendors,
    });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "STORE_MANAGER", "PURCHASE_MANAGER"]);
    const body = await parseBody(req, createItemSchema);

    const item = await prisma.item.create({
      data: {
        organizationId: user.organizationId,
        ...body,
        averageCost: body.standardPrice,
        qrCodeData: JSON.stringify({ code: body.itemCode, mpn: body.mpn }),
      },
    });

    await recordAuditLog({
      userId: user.id,
      action: "CREATE_ITEM",
      entityType: "Item",
      entityId: item.id,
      newValue: { itemCode: item.itemCode, mpn: item.mpn },
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
