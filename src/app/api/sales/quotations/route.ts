import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { generateDocNumber } from "@/lib/utils";
import { recordAuditLog } from "@/lib/audit";

const createQuoteSchema = z.object({
  customerId: z.string().min(1),
  validityDate: z.string().min(1),
  deliveryTerms: z.string().default("Ex-Works Bengaluru"),
  paymentTerms: z.string().default("50% Advance, 50% on Dispatch"),
  items: z
    .array(
      z.object({
        itemId: z.string().optional(),
        partNumber: z.string().min(1),
        description: z.string().min(1),
        quantity: z.number().positive(),
        unit: z.string().default("Nos"),
        unitPrice: z.number().min(0),
        discountPct: z.number().min(0).max(100).default(0),
        gstRate: z.number().min(0).default(18),
      })
    )
    .min(1),
});

const patchQuoteSchema = z.object({
  quotationId: z.string().min(1),
  action: z.enum(["APPROVE", "CONVERT_TO_SO", "REJECT"]),
});

export async function GET() {
  try {
    const user = await requireRole([
      "SUPER_ADMIN",
      "ADMIN",
      "SALES_MANAGER",
      "SALES_EXECUTIVE",
      "ACCOUNTS_MANAGER",
      "MANAGEMENT_VIEWER",
    ]);

    const [quotations, customers, items] = await Promise.all([
      prisma.salesQuotation.findMany({
        where: { organizationId: user.organizationId },
        include: {
          customer: { select: { id: true, companyName: true, gstin: true, billingAddress: true, shippingAddress: true } },
          items: true,
        },
        orderBy: { createdAt: "desc" },
      }),
      prisma.customer.findMany({
        where: { organizationId: user.organizationId, deletedAt: null },
        select: { id: true, companyName: true, customerCode: true },
      }),
      prisma.item.findMany({
        where: { organizationId: user.organizationId, deletedAt: null },
        select: { id: true, partNumber: true, mpn: true, name: true, standardPrice: true, unit: true },
      }),
    ]);

    return NextResponse.json({ quotations, customers, items });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "SALES_MANAGER", "SALES_EXECUTIVE"]);
    const body = await parseBody(req, createQuoteSchema);

    const exec = await prisma.salesExecutive.findFirst({ where: { userId: user.id } });

    let subtotal = 0;
    let gstAmount = 0;
    const itemRows = body.items.map((i) => {
      const base = i.quantity * i.unitPrice * (1 - i.discountPct / 100);
      const gst = (base * i.gstRate) / 100;
      subtotal += base;
      gstAmount += gst;
      return {
        itemId: i.itemId || null,
        partNumber: i.partNumber,
        description: i.description,
        quantity: i.quantity,
        unit: i.unit,
        unitPrice: i.unitPrice,
        discountPct: i.discountPct,
        gstRate: i.gstRate,
        totalAmount: Number((base + gst).toFixed(2)),
      };
    });

    const quotation = await prisma.salesQuotation.create({
      data: {
        organizationId: user.organizationId,
        customerId: body.customerId,
        salesExecutiveId: exec?.id ?? null,
        quotationNumber: generateDocNumber("SQ"),
        validityDate: new Date(body.validityDate),
        deliveryTerms: body.deliveryTerms,
        paymentTerms: body.paymentTerms,
        subtotal: Number(subtotal.toFixed(2)),
        gstAmount: Number(gstAmount.toFixed(2)),
        totalAmount: Number((subtotal + gstAmount).toFixed(2)),
        currency: "INR",
        status: "PENDING_APPROVAL",
        items: { create: itemRows },
      },
      include: { items: true, customer: true },
    });

    await recordAuditLog({
      userId: user.id,
      action: "CREATE_SALES_QUOTATION",
      entityType: "SalesQuotation",
      entityId: quotation.id,
      newValue: { quotationNumber: quotation.quotationNumber, totalAmount: quotation.totalAmount },
    });

    return NextResponse.json({ quotation }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "SALES_MANAGER", "SALES_EXECUTIVE"]);
    const body = await parseBody(req, patchQuoteSchema);

    const quote = await prisma.salesQuotation.findUnique({
      where: { id: body.quotationId },
      include: { items: true, customer: true },
    });
    if (!quote) return NextResponse.json({ error: "Quotation not found" }, { status: 404 });

    if (body.action === "APPROVE") {
      await requireRole(["SUPER_ADMIN", "SALES_MANAGER"]);
      const updated = await prisma.salesQuotation.update({
        where: { id: quote.id },
        data: { status: "ACCEPTED", approvedBy: user.fullName, approvedAt: new Date() },
      });
      return NextResponse.json({ quotation: updated });
    }

    if (body.action === "REJECT") {
      await requireRole(["SUPER_ADMIN", "SALES_MANAGER"]);
      const updated = await prisma.salesQuotation.update({
        where: { id: quote.id },
        data: { status: "REJECTED" },
      });
      return NextResponse.json({ quotation: updated });
    }

    if (body.action === "CONVERT_TO_SO") {
      const orderNumber = generateDocNumber("SO");
      const result = await prisma.$transaction(async (tx) => {
        const so = await tx.salesOrder.create({
          data: {
            organizationId: quote.organizationId,
            customerId: quote.customerId,
            salesExecutiveId: quote.salesExecutiveId,
            quotationId: quote.id,
            orderNumber,
            expectedDeliveryDate: new Date(Date.now() + 7 * 86400000),
            billingAddress: quote.customer.billingAddress,
            shippingAddress: quote.customer.shippingAddress,
            paymentTerms: quote.paymentTerms,
            subtotal: quote.subtotal,
            gstAmount: quote.gstAmount,
            totalAmount: quote.totalAmount,
            currency: "INR",
            status: "PENDING_APPROVAL",
            items: {
              create: quote.items.map((i) => ({
                itemId: i.itemId,
                partNumber: i.partNumber,
                description: i.description,
                orderedQty: i.quantity,
                unit: i.unit,
                unitPrice: i.unitPrice,
                discountPct: i.discountPct,
                gstRate: i.gstRate,
                totalAmount: i.totalAmount,
              })),
            },
            events: {
              create: {
                eventType: "CONVERTED_FROM_QUOTATION",
                description: `Sales Order ${orderNumber} converted from ${quote.quotationNumber}`,
                actorName: user.fullName,
              },
            },
          },
          include: { items: true },
        });

        await tx.salesQuotation.update({
          where: { id: quote.id },
          data: { status: "CONVERTED_TO_SO" },
        });

        return so;
      });

      return NextResponse.json({ salesOrder: result }, { status: 201 });
    }

    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (err) {
    return handleApiError(err);
  }
}
