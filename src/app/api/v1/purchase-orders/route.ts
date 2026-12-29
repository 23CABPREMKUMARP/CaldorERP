import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, requireRole } from "@/lib/auth";
import { handleApiError, parseBody, withIdempotency } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { generateDocNumber } from "@/lib/utils";
import { recordAuditLog } from "@/lib/audit";

const createPoSchema = z.object({
  vendorId: z.string().min(1),
  purchaseRequisitionId: z.string().optional(),
  expectedDeliveryDate: z.string().min(1),
  paymentTerms: z.string().default("Net 30"),
  deliveryTerms: z.string().default("DAP"),
  currency: z.string().default("USD"),
  shippingCharges: z.number().min(0).default(0),
  discountAmount: z.number().min(0).default(0),
  termsAndConditions: z.string().optional(),
  items: z
    .array(
      z.object({
        itemId: z.string().optional(),
        partNumber: z.string().min(1),
        mpn: z.string().optional(),
        manufacturer: z.string().optional(),
        description: z.string().min(1),
        quantity: z.number().positive(),
        unit: z.string().default("Nos"),
        unitPrice: z.number().min(0),
        taxRate: z.number().min(0).default(18),
      })
    )
    .min(1),
});

export async function GET() {
  try {
    const user = await requireAuth();
    const whereClause =
      user.role === "VENDOR" && user.vendorId
        ? { vendorId: user.vendorId }
        : { organizationId: user.organizationId };

    const [orders, vendors, approvedPrs] = await Promise.all([
      prisma.purchaseOrder.findMany({
        where: whereClause,
        include: {
          vendor: { select: { id: true, code: true, companyName: true, email: true } },
          createdBy: { select: { fullName: true } },
          items: true,
          events: { orderBy: { createdAt: "desc" } },
        },
        orderBy: { createdAt: "desc" },
      }),
      user.role === "VENDOR"
        ? []
        : prisma.vendor.findMany({
            where: { organizationId: user.organizationId, status: "APPROVED", deletedAt: null },
            select: { id: true, companyName: true, code: true },
          }),
      user.role === "VENDOR"
        ? []
        : prisma.purchaseRequisition.findMany({
            where: { organizationId: user.organizationId, status: "APPROVED" },
            include: { items: true, preferredVendor: true },
          }),
    ]);

    return NextResponse.json({ orders, vendors, approvedPrs });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "PURCHASE_MANAGER"]);
    const body = await parseBody(req, createPoSchema);

    return await withIdempotency(req, "/api/v1/purchase-orders", async () => {
      const org = await prisma.organization.findUnique({ where: { id: user.organizationId } });
      const poNumber = generateDocNumber("PO");

      const subtotal = body.items.reduce((s, i) => s + i.quantity * i.unitPrice, 0);
      const taxAmount = body.items.reduce(
        (s, i) => s + (i.quantity * i.unitPrice * (i.taxRate ?? 0)) / 100,
        0
      );
      const totalAmount = subtotal + taxAmount + body.shippingCharges - body.discountAmount;

      const po = await prisma.$transaction(async (tx) => {
        const created = await tx.purchaseOrder.create({
          data: {
            organizationId: user.organizationId,
            vendorId: body.vendorId,
            createdById: user.id,
            purchaseRequisitionId: body.purchaseRequisitionId || null,
            poNumber,
            expectedDeliveryDate: new Date(body.expectedDeliveryDate),
            billingAddress: org?.address || "Caldor HQ, Electronic City",
            shippingAddress: org?.address || "Main Electronics Store, Building A",
            paymentTerms: body.paymentTerms,
            deliveryTerms: body.deliveryTerms,
            currency: body.currency,
            subtotal: Number(subtotal.toFixed(2)),
            taxAmount: Number(taxAmount.toFixed(2)),
            discountAmount: body.discountAmount,
            shippingCharges: body.shippingCharges,
            totalAmount: Number(totalAmount.toFixed(2)),
            termsAndConditions: body.termsAndConditions,
            status: "SENT_TO_VENDOR",
            items: {
              create: body.items.map((i) => ({
                itemId: i.itemId || null,
                partNumber: i.partNumber,
                mpn: i.mpn || i.partNumber,
                manufacturer: i.manufacturer || null,
                description: i.description,
                quantity: i.quantity,
                unit: i.unit,
                unitPrice: i.unitPrice,
                taxRate: i.taxRate,
                totalPrice: Number((i.quantity * i.unitPrice).toFixed(2)),
              })),
            },
            events: {
              create: [
                {
                  eventType: "CREATED",
                  description: `PO ${poNumber} generated and sent to vendor`,
                  actorName: user.fullName,
                },
              ],
            },
          },
          include: { items: true, vendor: true },
        });

        if (body.purchaseRequisitionId) {
          await tx.purchaseRequisition.update({
            where: { id: body.purchaseRequisitionId },
            data: { status: "CONVERTED_TO_PO" },
          });
        }

        return created;
      });

      await recordAuditLog({
        userId: user.id,
        action: "CREATE_PO",
        entityType: "PurchaseOrder",
        entityId: po.id,
        newValue: { poNumber: po.poNumber, totalAmount: po.totalAmount },
      });

      return { status: 201, body: { order: po } };
    });
  } catch (err) {
    return handleApiError(err);
  }
}
