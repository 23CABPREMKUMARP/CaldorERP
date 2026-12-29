import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";

const patchSchema = z.object({
  action: z.enum(["APPROVE", "ARCHIVE", "CHECK_AVAILABILITY"]),
  buildQuantity: z.number().positive().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = await parseBody(req, patchSchema);

    if (body.action === "CHECK_AVAILABILITY") {
      await requireAuth();
      const qty = body.buildQuantity ?? 1;
      const bom = await prisma.bom.findUnique({
        where: { id },
        include: {
          revisions: {
            orderBy: { createdAt: "desc" },
            take: 1,
            include: {
              items: {
                include: {
                  item: { include: { inventories: true } },
                },
              },
            },
          },
        },
      });
      if (!bom) return NextResponse.json({ error: "BOM not found" }, { status: 404 });

      const rev = bom.revisions[0];
      const availability = (rev?.items ?? []).map((bi) => {
        const required = bi.quantity * qty;
        const available = bi.item
          ? bi.item.inventories.reduce((s, inv) => s + inv.availableQty, 0)
          : 0;
        return {
          partNumber: bi.partNumber,
          mpn: bi.mpn,
          description: bi.description,
          requiredQty: required,
          availableQty: available,
          shortageQty: Math.max(0, required - available),
          sufficient: available >= required,
        };
      });

      return NextResponse.json({ bomNumber: bom.bomNumber, buildQuantity: qty, availability });
    }

    const user = await requireRole(["SUPER_ADMIN", "RD_MANAGER"]);
    const newStatus = body.action === "APPROVE" ? "APPROVED" : "ARCHIVED";

    const updated = await prisma.bom.update({
      where: { id },
      data: { status: newStatus },
    });

    await recordAuditLog({
      userId: user.id,
      action: `BOM_${body.action}`,
      entityType: "Bom",
      entityId: id,
      newValue: { status: newStatus },
    });

    return NextResponse.json({ bom: updated });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "RD_MANAGER"]);
    const { id } = await context.params;
    await prisma.bom.update({
      where: { id },
      data: { deletedAt: new Date(), status: "ARCHIVED" },
    });
    await recordAuditLog({
      userId: user.id,
      action: "DELETE_BOM",
      entityType: "Bom",
      entityId: id,
    });
    return NextResponse.json({ deleted: true });
  } catch (err) {
    return handleApiError(err);
  }
}
