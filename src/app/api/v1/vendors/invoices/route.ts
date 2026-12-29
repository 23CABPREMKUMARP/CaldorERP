import { NextRequest, NextResponse } from "next/server";
import { InvoiceStatus } from "@prisma/client";
import { z } from "zod";
import { assertVendorScope, requireAuth, requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { recordAuditLog } from "@/lib/audit";

const createInvoiceSchema = z.object({
  purchaseOrderId: z.string().min(1),
  invoiceNumber: z.string().min(2),
  invoiceDate: z.string().min(1),
  subtotal: z.number().positive(),
  taxAmount: z.number().min(0).default(0),
  totalAmount: z.number().positive(),
  notes: z.string().optional(),
});

const verifySchema = z.object({
  invoiceId: z.string().min(1),
  status: z.nativeEnum(InvoiceStatus),
  paymentRef: z.string().optional(),
});

export async function GET() {
  try {
    const user = await requireAuth();
    const whereClause =
      user.role === "VENDOR" && user.vendorId ? { vendorId: user.vendorId } : {};

    const invoices = await prisma.invoice.findMany({
      where: whereClause,
      include: {
        vendor: { select: { companyName: true, gstin: true } },
        purchaseOrder: { select: { poNumber: true, totalAmount: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json({ invoices });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "VENDOR", "ACCOUNTS_FINANCE"]);
    const body = await parseBody(req, createInvoiceSchema);

    const po = await prisma.purchaseOrder.findUnique({ where: { id: body.purchaseOrderId } });
    if (!po) {
      return NextResponse.json({ error: "Purchase order not found" }, { status: 404 });
    }
    assertVendorScope(user, po.vendorId);

    const invoice = await prisma.invoice.create({
      data: {
        purchaseOrderId: po.id,
        vendorId: po.vendorId,
        invoiceNumber: body.invoiceNumber,
        invoiceDate: new Date(body.invoiceDate),
        subtotal: body.subtotal,
        taxAmount: body.taxAmount,
        totalAmount: body.totalAmount,
        currency: po.currency,
        notes: body.notes,
        status: "SUBMITTED",
      },
    });

    await recordAuditLog({
      userId: user.id,
      action: "SUBMIT_INVOICE",
      entityType: "Invoice",
      entityId: invoice.id,
      newValue: { invoiceNumber: invoice.invoiceNumber, totalAmount: invoice.totalAmount },
    });

    return NextResponse.json({ invoice }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "ACCOUNTS_FINANCE"]);
    const body = await parseBody(req, verifySchema);

    const invoice = await prisma.invoice.update({
      where: { id: body.invoiceId },
      data: {
        status: body.status,
        verifiedBy: user.fullName,
        verifiedAt: new Date(),
        paymentRef: body.paymentRef,
        paidAt: body.status === "PAID" ? new Date() : undefined,
      },
    });

    await recordAuditLog({
      userId: user.id,
      action: "UPDATE_INVOICE_STATUS",
      entityType: "Invoice",
      entityId: invoice.id,
      newValue: { status: body.status, paymentRef: body.paymentRef },
    });

    return NextResponse.json({ invoice });
  } catch (err) {
    return handleApiError(err);
  }
}
