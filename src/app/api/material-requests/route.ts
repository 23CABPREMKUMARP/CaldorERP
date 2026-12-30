import { NextRequest, NextResponse } from "next/server";
import { PriorityLevel } from "@prisma/client";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { generateDocNumber } from "@/lib/utils";
import { recordAuditLog } from "@/lib/audit";

const createMrSchema = z.object({
  projectName: z.string().trim().min(1, "Project name is required"),
  purpose: z.string().trim().min(1, "Purpose is required"),
  bomId: z.string().optional().nullable(),
  priority: z.nativeEnum(PriorityLevel).default("MEDIUM"),
  requiredDate: z.string().min(1, "Required date is required"),
  items: z
    .array(
      z.object({
        itemId: z.string().optional().nullable(),
        partNumber: z.string().trim().min(1, "Part number is required"),
        componentName: z.string().trim().min(1, "Component name is required"),
        requestedQty: z.coerce.number().positive("Quantity must be greater than 0"),
        unit: z.string().default("Nos"),
      })
    )
    .min(1, "At least one component is required"),
});

export async function GET() {
  try {
    const user = await requireRole(["SUPER_ADMIN", "ADMIN", "RD_EMPLOYEE"]);
    const whereClause =
      user.role === "RD_EMPLOYEE"
        ? { organizationId: user.organizationId, requestedById: user.id }
        : { organizationId: user.organizationId };

    const [requests, items, boms, warehouses] = await Promise.all([
      prisma.materialRequest.findMany({
        where: whereClause,
        include: {
          department: true,
          requestedBy: { select: { fullName: true, email: true } },
          approvedBy: { select: { fullName: true } },
          bom: { select: { bomNumber: true, productName: true } },
          items: {
            include: {
              item: { include: { inventories: true } },
            },
          },
          issues: {
            include: { items: true, issuedBy: { select: { fullName: true } } },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.item.findMany({
        where: { organizationId: user.organizationId, deletedAt: null },
        include: { inventories: true },
        orderBy: { itemCode: "asc" },
      }),
      prisma.bom.findMany({
        where: { organizationId: user.organizationId, deletedAt: null },
        select: { id: true, bomNumber: true, productName: true },
      }),
      prisma.warehouse.findMany({ where: { organizationId: user.organizationId } }),
    ]);

    return NextResponse.json({ requests, items, boms, warehouses });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "ADMIN", "RD_EMPLOYEE"]);
    const body = await parseBody(req, createMrSchema);

    let departmentId = user.departmentId;
    if (!departmentId) {
      const dept = await prisma.department.findFirst({ where: { organizationId: user.organizationId } });
      departmentId = dept!.id;
    }

    const requestNumber = generateDocNumber("MR");

    const mr = await prisma.materialRequest.create({
      data: {
        organizationId: user.organizationId,
        departmentId,
        requestedById: user.id,
        bomId: body.bomId || null,
        requestNumber,
        projectName: body.projectName,
        purpose: body.purpose,
        priority: body.priority,
        status: "PENDING_APPROVAL",
        requiredDate: new Date(body.requiredDate),
        items: {
          create: body.items.map((i) => ({
            itemId: i.itemId || null,
            partNumber: i.partNumber,
            componentName: i.componentName,
            requestedQty: i.requestedQty,
            issuedQty: 0,
            pendingQty: i.requestedQty,
            unit: i.unit,
          })),
        },
      },
      include: { items: true },
    });

    // Notify R&D Managers
    const managers = await prisma.user.findMany({
      where: { organizationId: user.organizationId, role: { name: "RD_MANAGER" } },
    });
    if (managers.length > 0) {
      await prisma.notification.createMany({
        data: managers.map((m) => ({
          userId: m.id,
          eventType: "NEW_RD_REQUEST",
          title: `New Material Request: ${mr.requestNumber}`,
          message: `${user.fullName} requested materials for ${mr.projectName}.`,
          severity: "INFO",
          entityUrl: "/material-requests",
        })),
      });
    }

    await recordAuditLog({
      userId: user.id,
      action: "CREATE_MATERIAL_REQUEST",
      entityType: "MaterialRequest",
      entityId: mr.id,
      newValue: { requestNumber: mr.requestNumber },
    });

    return NextResponse.json({ request: mr }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
