import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";

const updateSchema = z.object({
  legalName: z.string().min(2),
  address: z.string().min(5),
  gstin: z.string().min(15).max(15),
  stateCode: z.string().min(2).max(2),
  poPrefix: z.string().min(2),
  contactPerson: z.string().min(2),
  contactMobile: z.string().min(6),
  contactEmail: z.string().email(),
});

export async function GET() {
  try {
    const user = await requireAuth();
    const org = await prisma.organization.findUnique({
      where: { id: user.organizationId },
      select: {
        id: true,
        legalName: true,
        address: true,
        gstin: true,
        stateCode: true,
        poPrefix: true,
        contactPerson: true,
        contactMobile: true,
        contactEmail: true,
      },
    });
    return NextResponse.json({ company: org });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "ADMIN"]);
    const body = await parseBody(req, updateSchema);

    const updated = await prisma.organization.update({
      where: { id: user.organizationId },
      data: body,
    });

    await recordAuditLog({
      userId: user.id,
      action: "UPDATE_COMPANY_PO_SETTINGS",
      entityType: "Organization",
      entityId: updated.id,
      newValue: body,
    });

    return NextResponse.json({ company: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
