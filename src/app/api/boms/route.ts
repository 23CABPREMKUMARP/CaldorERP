import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";

const bomItemSchema = z.object({
  itemId: z.string().optional(),
  partNumber: z.string().min(1),
  mpn: z.string().min(1),
  manufacturerName: z.string().optional(),
  description: z.string().min(1),
  category: z.string().optional(),
  referenceDesignator: z.string().optional(),
  quantity: z.number().positive(),
  unit: z.string().default("Nos"),
  unitCost: z.number().min(0).default(0),
});

const createBomSchema = z.object({
  bomNumber: z.string().min(2),
  productName: z.string().min(2),
  projectCode: z.string().optional(),
  description: z.string().optional(),
  revisionCode: z.string().default("Rev A"),
  items: z.array(bomItemSchema).min(1),
});

export async function GET() {
  try {
    const user = await requireAuth();
    const boms = await prisma.bom.findMany({
      where: { organizationId: user.organizationId, deletedAt: null },
      include: {
        revisions: {
          orderBy: { createdAt: "desc" },
          include: {
            items: {
              include: {
                item: { include: { inventories: true } },
                preferredVendor: { select: { companyName: true } },
              },
            },
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ boms });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "RD_EMPLOYEE", "RD_MANAGER", "PURCHASE_MANAGER"]);
    const body = await parseBody(req, createBomSchema);

    const totalEstCost = body.items.reduce((sum, i) => sum + i.quantity * i.unitCost, 0);

    const bom = await prisma.bom.create({
      data: {
        organizationId: user.organizationId,
        bomNumber: body.bomNumber,
        productName: body.productName,
        projectCode: body.projectCode,
        description: body.description,
        activeRevision: body.revisionCode,
        status: "DRAFT",
        totalEstCost: Number(totalEstCost.toFixed(2)),
        revisions: {
          create: {
            revisionCode: body.revisionCode,
            changeSummary: "Initial BOM creation",
            status: "DRAFT",
            items: {
              create: body.items.map((i) => ({
                itemId: i.itemId || null,
                partNumber: i.partNumber,
                mpn: i.mpn,
                manufacturerName: i.manufacturerName,
                description: i.description,
                category: i.category,
                referenceDesignator: i.referenceDesignator,
                quantity: i.quantity,
                unit: i.unit,
                unitCost: i.unitCost,
                totalCost: Number((i.quantity * i.unitCost).toFixed(4)),
              })),
            },
          },
        },
      },
      include: { revisions: { include: { items: true } } },
    });

    await recordAuditLog({
      userId: user.id,
      action: "CREATE_BOM",
      entityType: "Bom",
      entityId: bom.id,
      newValue: { bomNumber: bom.bomNumber, productName: bom.productName },
    });

    return NextResponse.json({ bom }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
