import { NextRequest, NextResponse } from "next/server";
import { PriorityLevel } from "@prisma/client";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { generateDocNumber } from "@/lib/utils";
import { recordAuditLog } from "@/lib/audit";

const createPrSchema = z.object({
  reason: z.string().min(3),
  priority: z.nativeEnum(PriorityLevel).default("MEDIUM"),
  requiredDate: z.string().min(1),
  preferredVendorId: z.string().optional(),
  items: z
    .array(
      z.object({
        itemId: z.string().optional(),
        partNumber: z.string().min(1),
        mpn: z.string().optional(),
        description: z.string().min(1),
        requiredQty: z.number().positive(),
        unit: z.string().default("Nos"),
        estimatedUnitPrice: z.number().min(0).default(0),
        element14Sku: z.string().optional(),
        element14Stock: z.number().optional(),
        element14Price: z.number().optional(),
        element14ProductUrl: z.string().optional(),
      })
    )
    .min(1),
});

export async function GET() {
  try {
    const user = await requireAuth();
    const [requisitions, vendors, items] = await Promise.all([
      prisma.purchaseRequisition.findMany({
        where: { organizationId: user.organizationId },
        include: {
          department: true,
          requestedBy: { select: { fullName: true } },
          preferredVendor: { select: { id: true, companyName: true } },
          items: true,
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.vendor.findMany({
        where: { organizationId: user.organizationId, status: "APPROVED", deletedAt: null },
        select: { id: true, companyName: true, code: true },
      }),
      prisma.item.findMany({
        where: { organizationId: user.organizationId, deletedAt: null },
        select: { id: true, itemCode: true, partNumber: true, mpn: true, name: true, standardPrice: true, unit: true },
      }),
    ]);

    return NextResponse.json({ requisitions, vendors, items });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "STORE_MANAGER", "PURCHASE_MANAGER", "RD_MANAGER"]);
    const body = await parseBody(req, createPrSchema);

    let departmentId = user.departmentId;
    if (!departmentId) {
      const dept = await prisma.department.findFirst({ where: { organizationId: user.organizationId } });
      departmentId = dept!.id;
    }

    const prNumber = generateDocNumber("PR");
    const estimatedTotal = body.items.reduce(
      (sum, i) => sum + i.requiredQty * (i.element14Price ?? i.estimatedUnitPrice),
      0
    );

    const pr = await prisma.purchaseRequisition.create({
      data: {
        organizationId: user.organizationId,
        departmentId,
        requestedById: user.id,
        preferredVendorId: body.preferredVendorId || null,
        prNumber,
        reason: body.reason,
        priority: body.priority,
        status: "PENDING_APPROVAL",
        requiredDate: new Date(body.requiredDate),
        estimatedTotal: Number(estimatedTotal.toFixed(2)),
        source: body.items.some((i) => i.element14Sku) ? "ELEMENT14_SOURCING" : "MANUAL",
        items: {
          create: body.items.map((i) => ({
            itemId: i.itemId || null,
            partNumber: i.partNumber,
            mpn: i.mpn || i.partNumber,
            description: i.description,
            requiredQty: i.requiredQty,
            unit: i.unit,
            estimatedUnitPrice: i.estimatedUnitPrice,
            element14Sku: i.element14Sku || null,
            element14Stock: i.element14Stock ?? null,
            element14Price: i.element14Price ?? null,
            element14ProductUrl: i.element14ProductUrl || null,
            element14SnapshotAt: i.element14Sku ? new Date() : null,
          })),
        },
      },
      include: { items: true },
    });

    await recordAuditLog({
      userId: user.id,
      action: "CREATE_PR",
      entityType: "PurchaseRequisition",
      entityId: pr.id,
      newValue: { prNumber: pr.prNumber },
    });

    return NextResponse.json({ requisition: pr }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
