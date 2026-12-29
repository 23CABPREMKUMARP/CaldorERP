import { NextRequest, NextResponse } from "next/server";
import { VendorStatus } from "@prisma/client";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { generateDocNumber } from "@/lib/utils";
import { recordAuditLog } from "@/lib/audit";

const registerVendorSchema = z.object({
  companyName: z.string().min(2),
  gstin: z.string().optional(),
  pan: z.string().optional(),
  contactPerson: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(6),
  registeredAddress: z.string().min(5),
  bankName: z.string().optional(),
  bankAccountNumber: z.string().optional(),
  bankIfsc: z.string().optional(),
  productCategories: z.array(z.string()).default([]),
});

const statusSchema = z.object({
  vendorId: z.string().min(1),
  status: z.nativeEnum(VendorStatus),
});

export async function GET() {
  try {
    const user = await requireAuth();
    const vendors = await prisma.vendor.findMany({
      where: { organizationId: user.organizationId, deletedAt: null },
      include: {
        _count: { select: { purchaseOrders: true, invoices: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ vendors });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = await parseBody(req, registerVendorSchema);

    const vendor = await prisma.vendor.create({
      data: {
        organizationId: user.organizationId,
        code: generateDocNumber("VND"),
        ...body,
        status: VendorStatus.PENDING_APPROVAL,
      },
    });

    await recordAuditLog({
      userId: user.id,
      action: "REGISTER_VENDOR",
      entityType: "Vendor",
      entityId: vendor.id,
      newValue: { companyName: vendor.companyName, status: vendor.status },
    });

    return NextResponse.json({ vendor }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "PURCHASE_MANAGER"]);
    const { vendorId, status } = await parseBody(req, statusSchema);

    const vendor = await prisma.vendor.update({
      where: { id: vendorId },
      data: { status },
    });

    await recordAuditLog({
      userId: user.id,
      action: "VENDOR_STATUS_UPDATE",
      entityType: "Vendor",
      entityId: vendorId,
      newValue: { status },
    });

    return NextResponse.json({ vendor });
  } catch (err) {
    return handleApiError(err);
  }
}
