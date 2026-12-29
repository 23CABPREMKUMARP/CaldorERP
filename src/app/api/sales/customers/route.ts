import { NextRequest, NextResponse } from "next/server";
import { CustomerStatus } from "@prisma/client";
import { z } from "zod";
import { requireRole } from "@/lib/auth";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { prisma } from "@/lib/prisma";
import { generateDocNumber } from "@/lib/utils";
import { recordAuditLog } from "@/lib/audit";

const createCustomerSchema = z.object({
  companyName: z.string().min(2),
  contactPerson: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(6),
  gstin: z.string().optional(),
  pan: z.string().optional(),
  billingAddress: z.string().min(4),
  shippingAddress: z.string().min(4),
  stateCode: z.string().default("29"),
  category: z.string().default("Enterprise"),
  paymentTerms: z.string().default("Net 30"),
  creditLimit: z.number().min(0).default(500000),
  notes: z.string().optional(),
});

const patchCustomerSchema = z.object({
  action: z.enum(["UPDATE", "LOG_COMMUNICATION"]),
  customerId: z.string().min(1),
  status: z.nativeEnum(CustomerStatus).optional(),
  creditLimit: z.number().min(0).optional(),
  channel: z.string().optional(),
  subject: z.string().optional(),
  summary: z.string().optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireRole([
      "SUPER_ADMIN",
      "ADMIN",
      "SALES_MANAGER",
      "SALES_EXECUTIVE",
      "ACCOUNTS_MANAGER",
      "FINANCE_EXECUTIVE",
      "MANAGEMENT_VIEWER",
    ]);

    const q = req.nextUrl.searchParams.get("q")?.trim();

    const customers = await prisma.customer.findMany({
      where: {
        organizationId: user.organizationId,
        deletedAt: null,
        ...(q
          ? {
              OR: [
                { companyName: { contains: q, mode: "insensitive" } },
                { customerCode: { contains: q, mode: "insensitive" } },
                { gstin: { contains: q, mode: "insensitive" } },
                { contactPerson: { contains: q, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      include: {
        salesExecutive: { include: { user: { select: { fullName: true } } } },
        orders: { orderBy: { orderDate: "desc" }, take: 5 },
        quotations: { orderBy: { quotationDate: "desc" }, take: 5 },
        invoices: true,
        communications: { orderBy: { createdAt: "desc" }, take: 5 },
      },
      orderBy: { createdAt: "desc" },
    });

    const enriched = customers.map((c) => {
      const outstandingBalance = c.invoices
        .filter((i) => i.paymentStatus !== "PAID" && i.paymentStatus !== "CANCELLED")
        .reduce((s, i) => s + Math.max(0, i.totalAmount - i.paidAmount), 0);
      return { ...c, outstandingBalance: Number(outstandingBalance.toFixed(2)) };
    });

    return NextResponse.json({ customers: enriched });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "SALES_MANAGER", "SALES_EXECUTIVE"]);
    const body = await parseBody(req, createCustomerSchema);

    const exec = await prisma.salesExecutive.findFirst({ where: { userId: user.id } });

    const customer = await prisma.customer.create({
      data: {
        organizationId: user.organizationId,
        salesExecutiveId: exec?.id ?? null,
        customerCode: generateDocNumber("CUST"),
        ...body,
      },
    });

    await recordAuditLog({
      userId: user.id,
      action: "CREATE_CUSTOMER",
      entityType: "Customer",
      entityId: customer.id,
      newValue: { companyName: customer.companyName, customerCode: customer.customerCode },
    });

    return NextResponse.json({ customer }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireRole(["SUPER_ADMIN", "SALES_MANAGER", "SALES_EXECUTIVE"]);
    const body = await parseBody(req, patchCustomerSchema);

    if (body.action === "LOG_COMMUNICATION") {
      const comm = await prisma.customerCommunication.create({
        data: {
          customerId: body.customerId,
          channel: body.channel || "Email",
          subject: body.subject || "Follow-up",
          summary: body.summary || "",
          loggedBy: user.fullName,
        },
      });
      return NextResponse.json({ communication: comm }, { status: 201 });
    }

    const updated = await prisma.customer.update({
      where: { id: body.customerId },
      data: {
        ...(body.status ? { status: body.status } : {}),
        ...(body.creditLimit !== undefined ? { creditLimit: body.creditLimit } : {}),
      },
    });
    return NextResponse.json({ customer: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
