import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";

const patchSchema = z.object({
  action: z.enum(["APPROVE", "REJECT"]),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "PURCHASE_MANAGER"]);
    const { id } = await context.params;
    const { action } = await parseBody(req, patchSchema);

    const status = action === "APPROVE" ? "APPROVED" : "REJECTED";
    const updated = await prisma.purchaseRequisition.update({
      where: { id },
      data: { status },
    });

    await recordAuditLog({
      userId: user.id,
      action: `PR_${action}`,
      entityType: "PurchaseRequisition",
      entityId: id,
      newValue: { status },
    });

    return NextResponse.json({ requisition: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
