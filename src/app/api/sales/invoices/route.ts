import { NextRequest, NextResponse } from "next/server";
import { SalesPaymentMethod, SalesPaymentStatus } from "@prisma/client";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { calculateIndianGst } from "@/lib/gst";
import { generateDocNumber } from "@/lib/utils";
import { recordAuditLog } from "@/lib/audit";

const createInvoiceSchema = z.object({
  salesOrderId: z.string().min(1),
  orgStateCode: z.string().default("29"),
});

const patchInvoiceSchema = z.object({
  action: z.enum(["RECORD_PAYMENT", "ISSUE_CREDIT_NOTE", "ISSUE_DEBIT_NOTE"]),
  salesInvoiceId: z.string().min(1),
  amount: z.number().positive(),
  paymentMethod: z.nativeEnum(SalesPaymentMethod).optional(),
  transactionRef: z.string().optional(),
  reason: z.string().optional(),
});

export async function GET() {
  try {
    const user = await requireRole([
      "SUPER_ADMIN",
      "ADMIN",
      "SALES_MANAGER",
      "SALES_EXECUTIVE",
      "ACCOUNTS_MANAGER",
      "FINANCE_EXECUTIVE",
      "ACCOUNTS_FINANCE",
      "MANAGEMENT_VIEWER",
    ]);

    const invoices = await prisma.salesInvoice.findMany({
      where: { organizationId: user.organizationId },
      include: {
        customer: { select: { id: true, companyName: true, gstin: true, stateCode: true, billingAddress: true } },
        salesOrder: { select: { orderNumber: true } },
        items: true,
        payments: { orderBy: { paymentDate: "desc" } },
        creditNotes: true,
        debitNotes: true,
      },
      orderBy: { invoiceDate: "desc" },
    });

    return NextResponse.json({ invoices });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireRole([
      "SUPER_ADMIN",
      "SALES_MANAGER",
      "ACCOUNTS_MANAGER",
      "FINANCE_EXECUTIVE",
      "ACCOUNTS_FINANCE",
    ]);
    const body = await parseBody(req, createInvoiceSchema);

    const so = await prisma.salesOrder.findUnique({
      where: { id: body.salesOrderId },
      include: { customer: true, items: true },
    });
    if (!so) return NextResponse.json({ error: "Sales order not found" }, { status: 404 });

    let taxableValue = 0;
    let cgstAmount = 0;
    let sgstAmount = 0;
    let igstAmount = 0;
    let isInterstate = false;

    const itemRows = so.items.map((it) => {
      const base = it.orderedQty * it.unitPrice * (1 - it.discountPct / 100);
      const gst = calculateIndianGst(base, it.gstRate, body.orgStateCode, so.customer.stateCode);
      taxableValue += gst.taxableValue;
      cgstAmount += gst.cgstAmount;
      sgstAmount += gst.sgstAmount;
      igstAmount += gst.igstAmount;
      isInterstate = gst.isInterstate;

      return {
        itemId: it.itemId,
        partNumber: it.partNumber,
        description: it.description,
        quantity: it.orderedQty,
        unitPrice: it.unitPrice,
        discountPct: it.discountPct,
        taxableValue: gst.taxableValue,
        gstRate: it.gstRate,
        cgstAmount: gst.cgstAmount,
        sgstAmount: gst.sgstAmount,
        igstAmount: gst.igstAmount,
        totalAmount: gst.totalAmount,
      };
    });

    const invoice = await prisma.salesInvoice.create({
      data: {
        organizationId: so.organizationId,
        customerId: so.customerId,
        salesOrderId: so.id,
        invoiceNumber: generateDocNumber("SINV"),
        dueDate: new Date(Date.now() + 30 * 86400000),
        taxableValue: Number(taxableValue.toFixed(2)),
        cgstAmount: Number(cgstAmount.toFixed(2)),
        sgstAmount: Number(sgstAmount.toFixed(2)),
        igstAmount: Number(igstAmount.toFixed(2)),
        totalAmount: Number((taxableValue + cgstAmount + sgstAmount + igstAmount).toFixed(2)),
        currency: "INR",
        isInterstate,
        items: { create: itemRows },
      },
      include: { items: true, customer: true },
    });

    await recordAuditLog({
      userId: user.id,
      action: "CREATE_SALES_INVOICE",
      entityType: "SalesInvoice",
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
    const user = await requireRole([
      "SUPER_ADMIN",
      "ACCOUNTS_MANAGER",
      "FINANCE_EXECUTIVE",
      "ACCOUNTS_FINANCE",
    ]);
    const body = await parseBody(req, patchInvoiceSchema);

    const inv = await prisma.salesInvoice.findUnique({ where: { id: body.salesInvoiceId } });
    if (!inv) return NextResponse.json({ error: "Invoice not found" }, { status: 404 });

    if (body.action === "RECORD_PAYMENT") {
      const receiptNumber = generateDocNumber("RCPT");
      const newPaid = Number((inv.paidAmount + body.amount).toFixed(2));
      const newStatus: SalesPaymentStatus =
        newPaid >= inv.totalAmount ? "PAID" : "PARTIALLY_PAID";

      const result = await prisma.$transaction(async (tx) => {
        const payment = await tx.salesPayment.create({
          data: {
            salesInvoiceId: inv.id,
            receiptNumber,
            amount: body.amount,
            paymentMethod: body.paymentMethod || "NEFT",
            transactionRef: body.transactionRef || null,
            recordedBy: user.fullName,
          },
        });

        const updatedInv = await tx.salesInvoice.update({
          where: { id: inv.id },
          data: { paidAmount: newPaid, paymentStatus: newStatus },
        });

        return { payment, invoice: updatedInv };
      });

      return NextResponse.json(result, { status: 201 });
    }

    if (body.action === "ISSUE_CREDIT_NOTE") {
      const note = await prisma.creditNote.create({
        data: {
          salesInvoiceId: inv.id,
          noteNumber: generateDocNumber("CN"),
          amount: body.amount,
          reason: body.reason || "Sales return / price adjustment",
        },
      });
      return NextResponse.json({ creditNote: note }, { status: 201 });
    }

    if (body.action === "ISSUE_DEBIT_NOTE") {
      const note = await prisma.debitNote.create({
        data: {
          salesInvoiceId: inv.id,
          noteNumber: generateDocNumber("DN"),
          amount: body.amount,
          reason: body.reason || "Additional freight / price revision",
        },
      });
      return NextResponse.json({ debitNote: note }, { status: 201 });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
